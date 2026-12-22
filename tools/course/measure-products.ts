import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { compileContent, type CompiledContent } from '../authoring/compile-content.js';
import { openContent, openContentToRead } from '../node/node-content-store.js';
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
import { measureRacingLines, measuringVehicles } from '../authoring/measured-products.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { recordingStore, type StoreRecord } from '../authoring/recorded-store.js';
import type { ContentStore } from '../authoring/content-store.js';
import { prepareMeasurement, type MeasuredChange, type MeasureJob, type MeasureResult } from '../authoring/measure.js';
import type { PlannedProduct } from '../authoring/measurement-plan.js';
import type { MeasureWork } from './measure-worker.js';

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
  const named = `npm run measure -- ${verb}`;
  using writing = verb === 'compare' ? null : await openContent(named, 'measurement');
  using reading = writing ? null : openContentToRead(named);
  const { store } = (writing ?? reading)!;
  const { products, jobs, assemble, read } = await prepare(store, verb !== 'generate');
  const { changes, report } = assemble(await runJobs(jobs, read));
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
      summary: summary(products, changes),
      // Each saved product not kept as it was, and why.
      products: products.filter(({ decision }) => decision !== 'keep'),
      written: changes.filter((change) => change.text !== null).map((change) => change.path),
      removed: changes.filter((change) => change.text === null).map((change) => change.path),
      report,
    }),
  );
}

/** What was measured and what was written, counted apart: a file may be written with nothing measured. */
function summary(products: readonly PlannedProduct[], changes: readonly MeasuredChange[]) {
  const measured = products.filter(({ decision }) => decision === 'measure');
  const entries = measured.reduce((sum, { vehicles }) => sum + vehicles.length, 0);
  const rebuilt = products.filter(({ decision }) => decision === 'rebuild').length;
  const removed = changes.filter(({ text }) => text === null).length;
  return (
    `Measured ${measured.filter(({ vehicles }) => !vehicles.length).length} courses' racing lines and ${entries} ` +
    `vehicle entries; wrote ${changes.length - removed} files (${rebuilt} rebuilt from the values they held, nothing ` +
    `measured for them) and removed ${removed}`
  );
}

/**
 * The measurement of the content in `store`, with the record of what compiling it read. The content is compiled here, so
 * that it is released before the jobs run: the measurement keeps plain values alone.
 */
async function prepare(store: ContentStore, everything: boolean) {
  const { store: recording, record } = recordingStore(store);
  const content = requireCompiled(await compileContent(recording));
  return { ...(await prepareMeasurement(store, content, everything)), read: record };
}

/** Run the jobs on up to four workers, each on the content the plan read; each result by vehicle. */
async function runJobs(jobs: readonly MeasureJob[], read: StoreRecord): Promise<Map<string, MeasureResult>> {
  const results = new Map<string, MeasureResult>(),
    running = new Set<Worker>();
  let next = 0;
  const run = (job: MeasureJob) =>
    new Promise<MeasureResult>((resolve, reject) => {
      const worker = new Worker(new URL('./measure-worker.ts', import.meta.url), {
        workerData: { job, read } satisfies MeasureWork,
      });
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
  using opened = openContentToRead('npm run measure -- trace');
  const content: CompiledContent = requireCompiled(await compileContent(opened.store));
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
  const catalog = content.definitions.vehicles.map((candidate) => candidate.compiledVehicle.id);
  for (const vehicleId of measuringVehicles(content.seriesClasses, catalog).racingLines.get(course.id) ?? []) {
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
