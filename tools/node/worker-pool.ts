import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

/**
 * Run each of `jobs` on a worker of its own, at most `limit` at once: `script` posts one message, its job's result. The
 * results stand as their jobs do. The first job to fail, or to end with no result, ends them all with its error: no
 * other starts and those running are stopped before the promise settles.
 */
export async function runOnWorkers<J, R>(
  script: URL,
  jobs: readonly J[],
  limit: number,
  name: (job: J) => string,
): Promise<R[]> {
  const results = new Array<R>(jobs.length),
    running = new Set<Worker>();
  let next = 0;
  const run = (job: J) =>
    new Promise<R>((resolve, reject) => {
      const worker = new Worker(script, { workerData: job });
      running.add(worker);
      worker.once('message', resolve);
      worker.once('error', reject);
      worker.once('exit', (code) => {
        running.delete(worker);
        reject(new Error(`${name(job)} ended with no result (exit code ${code})`));
      });
    });
  const consume = async () => {
    while (next < jobs.length) {
      const at = next++;
      results[at] = await run(jobs[at]!);
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(limit, availableParallelism()) }, consume));
  } finally {
    next = jobs.length;
    await Promise.all([...running].map((worker) => worker.terminate()));
  }
  return results;
}
