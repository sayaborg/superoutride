import assert from 'node:assert/strict';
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

test('the first job to fail, or to end with no result, ends those running and starts no other (T39)', async () => {
  const run = async (failure) => {
    const started = new Int32Array(new SharedArrayBuffer(4));
    // The first job waits for the second to run; every other would run on for ever.
    const code = `
      Atomics.add(workerData.started, 0, 1);
      if (workerData.at) setInterval(() => {}, 1000);
      else { while (Atomics.load(workerData.started, 0) < 2); ${failure} }`;
    const jobs = [0, 1, 2, 3].map((at) => ({ at, started }));
    const error = await runOnWorkers(script(code), jobs, 2, name).catch((reason) => reason);
    return [error.message, Atomics.load(started, 0)];
  };
  assert.deepEqual(await run("throw new Error('No course');"), ['No course', 2]);
  assert.deepEqual(await run(''), ['Job 0 ended with no result (exit code 0)', 2]);
});
