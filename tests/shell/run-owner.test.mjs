import assert from 'node:assert/strict';
import test from 'node:test';
import { createPageRun, handOver } from '../../src/shell/run-owner.js';

// Runs that count how often each is disposed of.
function runs() {
  const made = [];
  return {
    made,
    next: async () => {
      const run = { disposed: 0, dispose: () => run.disposed++ };
      made.push(run);
      return run;
    },
  };
}
const refuse = () => {
  throw new Error('no screen');
};

test('a run is disposed of once when its acceptance fails, and never when it is accepted', async () => {
  const { made, next } = runs();
  await assert.rejects(handOver(next(), refuse), /no screen/);
  assert.equal(await handOver(next(), (run) => run), made[1]);
  await assert.rejects(handOver(Promise.reject(new Error('no course')), refuse), /no course/);
  assert.deepEqual(
    made.map((run) => run.disposed),
    [1, 0],
  );
});

test('the page holds one run: every request, failure, retry and leaving disposes of each run once', async () => {
  const { made, next } = runs();
  const page = createPageRun();
  const failures = [];
  const failed = (error) => failures.push(error.message);
  await page.request(next, () => {}, failed);
  // RETRY ends the held run before the next assembles.
  await page.request(
    () => {
      assert.equal(made[0].disposed, 1);
      return next();
    },
    () => {},
    failed,
  );
  // The run screen cannot take the next: LOAD FAILED, holding nothing.
  await page.request(next, refuse, failed);
  assert.equal(made[2].disposed, 1);
  // The assembly fails: there is nothing to dispose of, and BACK leaves nothing held.
  await page.request(
    () => Promise.reject(new Error('no course')),
    () => {},
    failed,
  );
  page.end();
  // Retrying succeeds, then the player leaves.
  await page.request(next, () => {}, failed);
  page.end();
  page.end();
  assert.deepEqual(failures, ['no screen', 'no course']);
  assert.deepEqual(
    made.map((run) => run.disposed),
    [1, 1, 1, 1],
  );
});

test('a request made while one runs is ignored, and the run is held only once its screen takes it', async () => {
  const { made, next } = runs();
  const page = createPageRun();
  let accept = () => {};
  const accepted = new Promise((resolve) => (accept = resolve));
  const first = page.request(next, () => accepted, assert.fail);
  await page.request(next, () => {}, assert.fail);
  // Leaving before the screen takes the run does not end the run being handed over.
  await Promise.resolve();
  page.end();
  accept();
  await first;
  assert.equal(made.length, 1);
  assert.equal(made[0].disposed, 0);
  page.end();
  assert.equal(made[0].disposed, 1);
});
