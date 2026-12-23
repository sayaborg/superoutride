import assert from 'node:assert/strict';
import test from 'node:test';
import { straightThrough } from '../../tools/originals/shared/piecewise-linear.ts';

test('a line through its knots holds each knot, its first value before the first and its last from the last on', () => {
  // A lane 0 wide over its first interval and 1 at its end.
  const line = straightThrough([
    [0, 0],
    [1, 0],
    [2, 1],
  ]);
  assert.deepEqual(
    [-1, 0, 0.5, 1, 1.5, 2, 3].map((p) => line.at(p)),
    [0, 0, 0, 0, 0.5, 1, 1],
  );
});
