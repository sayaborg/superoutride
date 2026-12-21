import { compileContent, compileRunInputs, type Compilation } from '../authoring/compile-content.js';
import { planMeasurement, runMeasureJob, type MeasureResult } from '../authoring/measure.js';
import { workerStore } from '../browser-shared/worker-store.js';
import type { JobMessage, JobRequest, MeasureMessage, MeasureRequest } from './measure-protocol.js';

/**
 * The workbench's measurement, off the page's thread. As coordinator it compiles the store without measured products,
 * plans, measures each vehicle's job on a worker of its own and returns the files to save; as job worker it measures
 * one job. Terminating the coordinator stops its job workers.
 */
const scope = globalThis as unknown as {
  addEventListener(type: 'message', listener: (event: MessageEvent<MeasureRequest | JobRequest>) => void): void;
  postMessage(message: MeasureMessage | JobMessage): void;
};

const compiled = <T>(result: Compilation<T>) => {
  if (!result.ok) throw new Error(`The content does not compile: ${result.diagnostics[0]?.message ?? ''}`);
  return result.value;
};

scope.addEventListener('message', async ({ data }) => {
  try {
    if (data.role === 'job') {
      // A job compiles what a run of its own courses reads, as the measurement tool's worker does.
      const content = compiled(await compileRunInputs(await workerStore(data.root, data.changes), data.job.courses));
      const result = runMeasureJob(content, data.job, (phase) => scope.postMessage({ type: 'progress', phase }));
      scope.postMessage({ type: 'result', result });
      return;
    }
    const started = performance.now();
    // The plan holds plain values; the compiled content it was made from is out of scope before the jobs run.
    const store = await workerStore(data.root, data.changes);
    const plan = await planMeasurement(store, compiled(await compileContent(store)), data.everything);
    scope.postMessage({
      type: 'plan',
      jobs: plan.jobs.map((job) => ({ vehicle: job.vehicleId, courses: job.courses, loudness: job.loudness })),
      racingLines: plan.racingLines,
      extra: plan.extra,
    });
    if (!data.run) return;
    const results = new Map<string, MeasureResult>();
    let next = 0;
    const consume = async () => {
      while (next < plan.jobs.length) {
        const job = plan.jobs[next++]!;
        const worker = new Worker(new URL('./measure-worker.js', import.meta.url), { type: 'module' });
        const result = await new Promise<MeasureResult>((resolve, reject) => {
          worker.addEventListener('message', ({ data: message }: MessageEvent<JobMessage>) => {
            if (message.type === 'progress')
              scope.postMessage({ type: 'progress', vehicle: job.vehicleId, phase: message.phase, done: results.size });
            else if (message.type === 'result') resolve(message.result);
            else reject(new Error(message.message));
          });
          worker.addEventListener('error', (event) => reject(new Error(event.message || 'a job worker could not run')));
          worker.addEventListener('messageerror', () => reject(new Error("a job worker's message could not be read")));
          worker.postMessage({ role: 'job', root: data.root, changes: data.changes, job } satisfies JobRequest);
        });
        worker.terminate();
        results.set(job.vehicleId, result);
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, data.workers) }, consume));
    const { changes, report } = plan.assemble(results);
    const files: [string, string | null][] = changes.map(({ path, text }) => [path, text]);
    scope.postMessage({ type: 'done', seconds: (performance.now() - started) / 1000, files, report });
  } catch (error) {
    scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
});
