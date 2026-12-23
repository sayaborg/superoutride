import assert from 'node:assert/strict';
import test from 'node:test';
import { within } from './waits.mjs';

test('a wait ends: with what it waits for, with its failure, or naming what never came', async () => {
  assert.equal(await within(Promise.resolve(3), 'an answer'), 3);
  await assert.rejects(within(Promise.reject(new Error('refused')), 'an answer'), /^Error: refused/);
  await assert.rejects(within(new Promise(() => {}), 'an answer', 0.01), /an answer: not within 0.01 seconds/);
});
