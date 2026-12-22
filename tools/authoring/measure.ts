import { playableLoudness } from '../../src/audio/engine-chain.js';
import { MIX_SETTING_RANGES } from '../../src/audio/sound-graph.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import type { EngineLoudnessEntry } from '../../src/content/engine-loudness.js';
import { readRacingLines, type RacingLineDocument } from '../../src/content/racing-line.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { formatSavedJson } from '../../src/content/saved-json.js';
import type { RunInputs } from './compile-content.js';
import type { ContentStore } from './content-store.js';
import { measureEngineLoudness } from './engine-loudness.js';
import { referenceTimesOf } from './course-reference.js';
import { measureRacingLines, type SavedReferenceVehicle } from './measured-products.js';
import { planMeasurement, type MeasuredContent, type PlannedProduct } from './measurement-plan.js';
import { procedureSha256 } from './procedure.js';
import { RACING_LINE_PROCEDURE } from './racing-line.js';
import { runCourseReference } from './reference-run.js';

/**
 * Measuring by the plan (`planMeasurement`): its racing lines solved, its jobs, one a vehicle, and the files their
 * results make. The measurement tool runs the jobs on its workers and
 * writes the files.
 */

/**
 * One vehicle's measurements: its reference runs on each named course, driving that course's racing lines, and its
 * engine loudness when `loudness` is set.
 */
export interface MeasureJob {
  readonly vehicleId: string;
  /** The vehicle's identity, which its saved entries carry. */
  readonly vehicleSha256: string;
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

/** A measurement to run: the plan's answer for each saved product, the jobs, and the files their results make. */
export interface Measurement {
  readonly products: readonly PlannedProduct[];
  /** One per vehicle with anything to measure. */
  readonly jobs: readonly MeasureJob[];
  /**
   * The changes the results make to the saved products, each file whose text differs from the one saved and each product
   * nothing owns removed; and what was measured, each time that changed by gate and lap.
   */
  assemble(results: ReadonlyMap<string, MeasureResult>): { changes: MeasuredChange[]; report: unknown[] };
}

/**
 * Run one job on what a run of its courses reads (`compileRunInputs`).
 */
export function runMeasureJob(content: RunInputs, job: MeasureJob): MeasureResult {
  const entry = content.definitions.vehicles.find((vehicle) => vehicle.compiledVehicle.id === job.vehicleId)!;
  const vehicle = createRunVehicle(entry, content.definitions.driving);
  const catalog = { vehicles: content.definitions.vehicles };
  const runs = job.courses.map((id) => {
    const course = content.courses.find((candidate) => candidate.id === id)!;
    const lines = requireLoaded(readRacingLines(course, job.racingLines[id]));
    const run = runCourseReference(course, vehicle, catalog, course.rules.maxLaps, lines);
    return {
      course: id,
      entry: { vehicleId: job.vehicleId, vehicleSha256: job.vehicleSha256, ...referenceTimesOf(course, run) },
      recoveries: run.metrics.recoveries,
    };
  });
  const lufs = job.loudness ? measureEngineLoudness(entry, content.audio.control) : null;
  if (lufs !== null && !playableLoudness(lufs, MIX_SETTING_RANGES.engineDriveLufs))
    throw new Error(`The engine of ${job.vehicleId} measures ${lufs} LUFS, at which none plays`);
  return { vehicleId: job.vehicleId, runs, lufs };
}

/**
 * Prepare the measurement of what the products saved in `store` lack for `content`, or of `everything`: plan it, solve
 * the racing lines the plan measures, and plan again with them, since the reference runs drive them.
 */
export async function prepareMeasurement(
  store: ContentStore,
  content: MeasuredContent,
  everything: boolean,
): Promise<Measurement> {
  const lineSha256 = await procedureSha256(RACING_LINE_PROCEDURE);
  const { lines } = await planMeasurement(store, content, { everything });
  const solved = new Map<string, RacingLineDocument>();
  for (const course of content.courses) {
    const line = lines.get(course.id);
    if (line?.product.decision === 'measure')
      solved.set(
        course.id,
        measureRacingLines(course, RACING_LINE_PROCEDURE, lineSha256, line.timing, content.definitions.vehicles),
      );
  }
  const plan = await planMeasurement(store, content, { everything, solved });
  const jobs = [...plan.vehicles.values()].flatMap(({ vehicleId, vehicleSha256 }): MeasureJob[] => {
    const courses = [...plan.times].filter(([, { product }]) => product.vehicles.includes(vehicleId)).map(([id]) => id);
    const loudness = plan.loudness.product.vehicles.includes(vehicleId);
    if (!courses.length && !loudness) return [];
    return [
      {
        vehicleId,
        vehicleSha256,
        courses,
        racingLines: Object.fromEntries(courses.map((id) => [id, plan.lines.get(id)!.document!])),
        loudness,
      },
    ];
  });
  return { products: plan.products, jobs, assemble: assembler(plan) };
}

/** The files the results of a plan's jobs make. It holds the plan alone, so the compiled content is released. */
function assembler({
  products,
  lines,
  times,
  loudness,
  loudnessInputs,
}: Awaited<ReturnType<typeof planMeasurement>>): Measurement['assemble'] {
  return (results) => {
    const report: unknown[] = [];
    const changes: MeasuredChange[] = [];
    // A file is written only where its text differs from what is saved there.
    const write = ({ product, text }: { product: PlannedProduct; text: string | null }, value: unknown) => {
      const next = formatSavedJson(value);
      if (next !== text) changes.push({ path: product.path, text: next });
    };
    for (const [id, file] of lines) {
      if (file.product.decision === 'measure') report.push({ racingLines: id });
      write(file, file.document);
    }
    for (const [id, file] of times) {
      const measured = new Map<string, SavedReferenceVehicle>();
      for (const vehicle of file.product.vehicles) {
        // A run that recovered still measures; the report counts its recoveries.
        const { entry, recoveries } = results.get(vehicle)!.runs.find((run) => run.course === id)!;
        measured.set(vehicle, entry);
        report.push({ course: id, vehicle, recoveries, changes: timeChanges(file.previous.get(vehicle), entry) });
      }
      write(file, file.complete(measured));
    }
    const measured = new Map<string, EngineLoudnessEntry>();
    for (const vehicleId of loudness.product.vehicles) {
      const lufs = results.get(vehicleId)!.lufs!;
      measured.set(vehicleId, { vehicleId, inputsSha256: loudnessInputs.get(vehicleId)!, lufs });
      report.push({ engineLoudness: vehicleId, before: loudness.previous.get(vehicleId)?.lufs ?? null, lufs });
    }
    write(loudness, loudness.complete(measured));
    for (const { path, decision } of products) if (decision === 'remove') changes.push({ path, text: null });
    return { changes, report };
  };
}

/** Every reference time that changed, by gate and lap; `before` is null where nothing saved is comparable. */
function timeChanges(before: SavedReferenceVehicle | undefined, after: SavedReferenceVehicle) {
  const times = (saved: SavedReferenceVehicle) => [
    { gate: 'START', lap: null, seconds: saved.initialSeconds },
    ...saved.after.flatMap(([gate, laps]) => laps.map((seconds, index) => ({ gate, lap: index + 1, seconds }))),
  ];
  const prior = before ? times(before) : [];
  return times(after).flatMap(({ gate, lap, seconds }) => {
    const saved = prior.find((time) => time.gate === gate && time.lap === lap)?.seconds ?? null;
    return saved === seconds ? [] : [{ gate, lap, before: saved, after: seconds }];
  });
}
