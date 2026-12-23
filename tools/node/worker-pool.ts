import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

/**
 * Run each of `jobs` on a worker of its own, at most `limit` alive at once: `script` posts one message, its job's
 * result, and the job is done when its worker has ended. The results stand as their jobs do. The first job to fail, or
 * to end with no result, ends them all with its error: no other starts and those running are stopped before the promise
 * settles.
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
  const run = (at: number) =>
    new Promise<void>((resolve, reject) => {
      const worker = new Worker(script, { workerData: jobs[at] });
      let done = false;
      running.add(worker);
      worker.once('message', (result: R) => {
        results[at] = result;
        done = true;
      });
      worker.once('error', reject);
      worker.once('exit', (code) => {
        running.delete(worker);
        if (done) resolve();
        else reject(new Error(`${name(jobs[at]!)} ended with no result (exit code ${code})`));
      });
    });
  const consume = async () => {
    while (next < jobs.length) await run(next++);
  };
  try {
    await Promise.all(Array.from({ length: Math.min(limit, availableParallelism()) }, consume));
  } finally {
    next = jobs.length;
    await Promise.all([...running].map((worker) => worker.terminate()));
  }
  return results;
}
