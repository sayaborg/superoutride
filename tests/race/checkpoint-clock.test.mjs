import assert from 'node:assert/strict';
import test from 'node:test';
import { createCheckpointClock } from '../../src/race/checkpoint-clock.js';
import { STEPS_PER_SECOND } from '../../src/race/fixed-step.js';

// Budgets of `initialMs`, every checkpoint awarding `awardMs`.
const budgets = (initialMs, awardMs = 0) => ({ initialMs, after: () => awardMs });
const checkpoint = (u) => ({ landmark: { id: 'gate' }, lap: 1, u, finish: false });
const finish = (u) => ({ landmark: { id: 'goal' }, lap: 1, u, finish: true });
// Whole steps run without a crossing.
const run = (clock, steps) => {
  for (let i = 0; i < steps; i++) {
    clock.beginStep();
    clock.completeStep(null);
  }
};

// Race time is made from the whole steps since GO, never summed: a crossing exactly at the deadline is accepted
// however many steps it lies after GO, and one just after it is refused.
test('a crossing exactly at the deadline is accepted, and one just after it refused', () => {
  for (const seconds of [1, 5, 10, 300]) {
    const at = createCheckpointClock(budgets(seconds * 1000));
    run(at, seconds * STEPS_PER_SECOND - 1);
    at.beginStep();
    assert.equal(at.expirySeconds, seconds, `${seconds} s`);
    assert.ok(at.admit(finish(1)), `${seconds} s`);
    const after = createCheckpointClock(budgets(seconds * 1000));
    run(after, seconds * STEPS_PER_SECOND);
    after.beginStep();
    assert.ok(!after.admit(finish(1e-9)), `${seconds} s`);
    assert.equal(after.elapsedSeconds, seconds);
  }
});

test('an extension moves the deadline exactly, at once for later crossings of the same step', () => {
  // 1 s, then a checkpoint half way through the last step earns 2.5 s: the step's finish at its end is accepted.
  const clock = createCheckpointClock(budgets(1000, 2500));
  run(clock, STEPS_PER_SECOND - 1);
  clock.beginStep();
  assert.ok(clock.admit(checkpoint(0.5)));
  assert.equal(clock.deadlineSeconds, 3.5);
  assert.equal(clock.expirySeconds, null);
  assert.ok(clock.admit(checkpoint(1)));
  assert.equal(clock.deadlineSeconds, 6);
  clock.completeStep(null);
  // Exactly at the moved deadline, 5 s on: accepted; just after it: refused.
  run(clock, 5 * STEPS_PER_SECOND - 1);
  clock.beginStep();
  assert.equal(clock.expirySeconds, 6);
  assert.ok(clock.admit(finish(1)));
  assert.ok(!clock.admit(finish(1 + 1e-9)));
  // A run that ends within a step stops race time there.
  clock.completeStep(6);
  assert.equal(clock.elapsedSeconds, 6);
});
