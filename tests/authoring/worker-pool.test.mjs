import assert from 'node:assert/strict';
import { availableParallelism } from 'node:os';
import test from 'node:test';
import { runOnWorkers } from '../../tools/node/worker-pool.ts';

const script = (code) =>
  new URL(
    `data:text/javascript,${encodeURIComponent(`import { parentPort, workerData } from 'node:worker_threads';${code}`)}`,
  );
const name = (job) => `Job ${job.at}`;

test('the results stand as their jobs do, whichever ends first', async () => {
  const later = script('setTimeout(() => parentPort.postMessage(workerData.at), workerData.wait);');
  const jobs = [200, 0, 50, 0].map((wait, at) => ({ at, wait }));
  assert.deepEqual(await runOnWorkers(later, jobs, 3, name), [0, 1, 2, 3]);
});

test('a job is done when its worker has ended, not when it posts, so no more are alive than the limit (T10)', async () => {
  const counts = new Int32Array(new SharedArrayBuffer(8)); // Those alive, and the most ever.
  const lingering = script(`
    const { counts, at } = workerData, alive = Atomics.add(counts, 0, 1) + 1;
    if (alive > Atomics.load(counts, 1)) Atomics.store(counts, 1, alive);
    parentPort.postMessage(at);
    setTimeout(() => Atomics.sub(counts, 0, 1), 200);`);
  const jobs = [0, 1, 2].map((at) => ({ at, counts }));
  assert.deepEqual(await runOnWorkers(lingering, jobs, 1, name), [0, 1, 2]);
  assert.deepEqual([...counts], [0, 1]);
});

test('the first job to fail, or to end with no result, ends those running and starts no other (T39)', async () => {
  // As many as run at once here: one alone on a machine of one processor.
  const together = Math.min(2, availableParallelism());
  const run = async (failure) => {
    const started = new Int32Array(new SharedArrayBuffer(4));
    // The first job waits for those beside it to run; every other would run on for ever.
    const code = `
      Atomics.add(workerData.started, 0, 1);
      if (workerData.at) setInterval(() => {}, 1000);
      else { while (Atomics.load(workerData.started, 0) < ${together}); ${failure} }`;
    const jobs = [0, 1, 2, 3].map((at) => ({ at, started }));
    const error = await runOnWorkers(script(code), jobs, 2, name).catch((reason) => reason);
    return [error.message, Atomics.load(started, 0)];
  };
  assert.deepEqual(await run("throw new Error('No course');"), ['No course', together]);
  assert.deepEqual(await run(''), ['Job 0 ended with no result (exit code 0)', together]);
});
