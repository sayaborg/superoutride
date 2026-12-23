import assert from 'node:assert/strict';
import test from 'node:test';
import { tuningCheck } from './tuning-allowances.mjs';

test('a tuning allowance holds for the tuning it was measured of alone', () => {
  const hold = tuningCheck((past) => Math.abs(past) <= 0.05, { TUNED: -0.0507 }, ['TUNED', 'OTHER']);
  hold('TUNED', -0.05070001, 'as measured');
  assert.throws(() => hold('TUNED', 0.0507, 'as far the other way'), /another tuning/);
  assert.throws(() => hold('TUNED', -0.0506, 'changed, and nearer the bound'), /another tuning/);
  assert.throws(() => hold('TUNED', -0.05, 'within the bound again'), /allowance goes/);
  hold('OTHER', 0.05, 'without an allowance');
  assert.throws(() => hold('OTHER', -0.0507, 'without an allowance'), /without an allowance/);
  assert.throws(() => tuningCheck(() => true, { GONE: 1 }, ['TUNED']), /does not drive it/);
});
