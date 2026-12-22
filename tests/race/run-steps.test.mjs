import assert from 'node:assert/strict';
import test from 'node:test';
import { stepUntil, throughReady } from './run-steps.mjs';

test('a wait ends: it counts the steps to what it waits for, and fails where that never comes', () => {
  let at = 0;
  const step = () => (at += 1);
  assert.equal(
    stepUntil(() => at === 3, step, 3, 'the third step'),
    3,
  );
  assert.throws(() => stepUntil(() => false, step, 10, 'nothing'), /nothing: not within 10 steps/);
  // A race that never leaves READY.
  assert.throws(() => throughReady({ outcome: { status: 'READY' }, advance() {} }), /GO: not within/);
});
