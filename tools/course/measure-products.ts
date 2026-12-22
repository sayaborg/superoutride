import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { compileContent, type CompiledContent } from '../authoring/compile-content.js';
import { createNodeContentStore, openContent } from '../node/node-content-store.js';
import { createRunVehicle, runVehicleSha256 } from '../../src/content/run-vehicle.js';
import {
  atomicWrite,
  numberOption,
  options,
  outsideContent,
  reportError,
  requireCompiled,
  valueOptions,
} from '../node/authoring-io.js';
import { requireInput } from '../authoring/authoring-error.js';
import { procedureSha256 } from '../authoring/procedure.js';
import { REFERENCE_RUN, runCourseReference } from '../authoring/reference-run.js';
import { RACING_LINE_PROCEDURE } from '../authoring/racing-line.js';
import { readRacingLines } from '../../src/content/racing-line.js';
import { measureRacingLines, racingLineVehicles } from '../authoring/measured-products.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { planMeasurement, type MeasureJob, type MeasureResult } from '../authoring/measure.js';

/**
 * The measured products' tool. `generate` measures again only what is stale (or absent) and writes it; `regenerate`
 * measures and writes everything; `compare` measures everything and writes nothing, failing on any difference;
 * `trace` writes one complete measurement or reference run to a disposable file.
 */
const USAGE =
  'Usage: npm run measure -- generate | regenerate | compare | trace --vehicle ID --course ID [--laps N] --out file';

const [verb, ...args] = process.argv.slice(2);
try {
  if (verb === 'trace') await trace(args);
  else {
    requireInput(['generate', 'regenerate', 'compare'].includes(verb!) && !args.length, '/arguments', USAGE);
    await measure(verb as 'generate' | 'regenerate' | 'compare');
  }
} catch (error) {
  reportError(error);
}

async function measure(verb: 'generate' | 'regenerate' | 'compare') {
  const started = performance.now();
  using writing = verb === 'compare' ? null : await openContent(`npm run measure -- ${verb}`, 'measurement');
  const store = writing?.store ?? createNodeContentStore();
  // The compiled content serves the plan alone: the plan keeps plain values, so it is released before the jobs run.
  const plan = await planMeasurement(store, requireCompiled(await compileContent(store)), verb !== 'generate');
  const { changes, report } = plan.assemble(await runJobs(plan.jobs));
  const seconds = Math.round((performance.now() - started) / 100) / 10;
  if (!writing) {
    const differences = changes.map((change) => change.path);
    console.log(
      JSON.stringify({ ok: !differences.length, seconds, differences, report: differences.length ? report : [] }),
    );
    if (differences.length) process.exitCode = 1;
    return;
  }
  await writing.apply(
    changes.map(({ path: file, text }) => ({
      path: file,
      bytes: text === null ? null : new TextEncoder().encode(text),
    })),
  );
  console.log(
    JSON.stringify({
      ok: true,
      seconds,
      // Why each product measured again was stale.
      stale: plan.reasons,
      measured: plan.jobs.map(({ vehicleId, courses: due, loudness }) => ({
        vehicle: vehicleId,
        courses: due,
        loudness,
      })),
      written: changes.filter((change) => change.text !== null).map((change) => change.path),
      removed: changes.filter((change) => change.text === null).map((change) => change.path),
      report,
    }),
  );
}

/** Run the jobs on up to four workers; each result by vehicle. */
async function runJobs(jobs: readonly MeasureJob[]): Promise<Map<string, MeasureResult>> {
  const results = new Map<string, MeasureResult>(),
    running = new Set<Worker>();
  let next = 0;
  const run = (job: MeasureJob) =>
    new Promise<MeasureResult>((resolve, reject) => {
      const worker = new Worker(new URL('./measure-worker.ts', import.meta.url), { workerData: job });
      running.add(worker);
      worker.once('message', resolve);
      worker.once('error', reject);
      worker.once('exit', (code) => {
        running.delete(worker);
        if (code !== 0) reject(new Error(`Measurement worker ${job.vehicleId} exited with ${code}`));
      });
    });
  const consume = async () => {
    while (next < jobs.length) {
      const job = jobs[next++]!;
      results.set(job.vehicleId, await run(job));
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, consume));
  } finally {
    await Promise.all([...running].map((worker) => worker.terminate()));
  }
  return results;
}

/** One complete reference run of a course a class runs, in a disposable file. */
async function trace(args: readonly string[]) {
  const opts = options(args, valueOptions(['--vehicle', '--course', '--laps', '--out']));
  requireInput(opts.has('--vehicle') && opts.has('--course') && opts.has('--out'), '/arguments', USAGE);
  const output = await outsideContent(opts.get('--out')!);
  const content: CompiledContent = requireCompiled(await compileContent(createNodeContentStore()));
  const entry = content.definitions.vehicles.find((e) => e.compiledVehicle.id === opts.get('--vehicle'));
  requireInput(entry, '/vehicle', 'Unknown catalog vehicle');
  const vehicle = createRunVehicle(entry, content.definitions.driving);
  const series = content.seriesClasses.find(({ course }) => course.id === opts.get('--course'));
  requireInput(series, '/course', 'Reference runs need a course a class runs');
  const { course } = series;
  const lapCount = numberOption(opts, '--laps', { min: 1, whole: true }, series.settings.laps);
  // The course's racing lines, solved as the measured product's are.
  const lineSha256 = await procedureSha256(RACING_LINE_PROCEDURE);
  const timing = [];
  for (const vehicleId of racingLineVehicles(
    course.id,
    content.seriesClasses,
    content.definitions.vehicles.map((candidate) => candidate.compiledVehicle.id),
  )) {
    const timed = createRunVehicle(
      content.definitions.vehicles.find((candidate) => candidate.compiledVehicle.id === vehicleId)!,
      content.definitions.driving,
    );
    timing.push({ vehicleId, vehicleSha256: await runVehicleSha256(timed), vehicle: timed });
  }
  const lines = requireLoaded(
    readRacingLines(
      course,
      measureRacingLines(course, RACING_LINE_PROCEDURE, lineSha256, timing, content.definitions.vehicles),
    ),
  );
  const result = {
    format: 'superoutride.reference-run',
    version: 5,
    courseBuildSha256: course.identity.buildSha256,
    procedureSha256: await procedureSha256(REFERENCE_RUN),
    vehicle,
    ...runCourseReference(course, vehicle, { vehicles: content.definitions.vehicles }, lapCount, lines, true),
  };
  await atomicWrite(output, JSON.stringify(result) + '\n');
  console.log(JSON.stringify({ ok: true, output, format: result.format, procedureSha256: result.procedureSha256 }));
}
