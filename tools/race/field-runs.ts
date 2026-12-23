import { namedOption, numberOption, options, reportError, valueOptions } from '../node/authoring-io.js';
import { runOnWorkers } from '../node/worker-pool.js';
import { requireInput } from '../authoring/authoring-error.js';
import { readDeliveredContent } from '../node/read-content.js';
import { loadCourseIndex } from '../../src/content/course-index.js';
import type { FieldRunJob, runField } from './field-run.js';

/**
 * The field runs ([Development](../../docs/guide/development.md#field-runs)): FREE PLAY's RACE on every delivered
 * course (or `--course`'s), the player driven by its run driver with `--rivals` rivals (11) and `--traffic` (ON, its
 * RACE + TRAFFIC; OFF), for `--seconds` from GO (300), seed `--seed` (0), `--vehicle` the player's (TESTAROSSA); up to
 * three courses at once, each on a worker. It prints one JSON result: each course's run, and the courses whose race
 * threw or whose vehicles' state held a number not finite, and exits 1 when there are any. It reads the build's
 * delivered content (`npm run build`).
 */
/** Courses run at once: each holds a whole race and its scene. */
const WORKERS = 3;

type FieldRun = Awaited<ReturnType<typeof runField>>;

try {
  const opts = options(
    process.argv.slice(2),
    valueOptions(['--course', '--vehicle', '--rivals', '--traffic', '--seconds', '--seed']),
  );
  const whole = (name: string, fallback: number, min: number, max?: number) =>
    numberOption(opts, name, { min, max, whole: true }, fallback);
  const index = await loadCourseIndex(await readDeliveredContent());
  const courses = opts.has('--course') ? [opts.get('--course')!] : index.map((c) => c.id);
  for (const id of courses)
    requireInput(
      index.some((c) => c.id === id),
      '/arguments/--course',
      `No delivered course ${id}`,
    );
  const base = {
    vehicle: opts.get('--vehicle') ?? 'TESTAROSSA',
    rivals: whole('--rivals', 11, 0),
    traffic: namedOption(opts, '--traffic', ['ON', 'OFF'], String)[0] === 'ON',
    seconds: whole('--seconds', 300, 1),
    seed: whole('--seed', 0, 0, 0xffffffff),
  };
  const runs = await runOnWorkers<FieldRunJob, FieldRun>(
    new URL('./field-run-worker.ts', import.meta.url),
    courses.map((course) => ({ ...base, course })),
    WORKERS,
    ({ course }) => `Field run ${course}`,
  );
  const faults = runs.filter((r) => r.stopped || r.nonFinite).map((r) => r.course);
  console.log(JSON.stringify({ ok: faults.length === 0, ...base, faults, runs }));
  if (faults.length) process.exitCode = 1;
} catch (error) {
  reportError(error);
}
