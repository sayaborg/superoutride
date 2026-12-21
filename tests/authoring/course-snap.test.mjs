import assert from 'node:assert/strict';
import test from 'node:test';
import { snapCourseValue } from '../../tools/authoring/course-edits.ts';

test('a value on the grid stays where it is, for any step, negative or snapped again', () => {
  for (const step of [0.125, 1.25, 0.1, 0.07, 0.001, 2.5, 1 / 3, 0.025])
    for (let n = -40; n <= 40; n++) {
      const on = snapCourseValue(n * step + step / 3, step);
      assert.equal(snapCourseValue(on, step), on, `${n} × ${step}`);
      assert.ok(Math.abs(on - n * step) <= Math.abs(n * step) * 1e-15, `${n} × ${step}: ${on}`);
    }
  assert.equal(snapCourseValue(0.125, 0.125), 0.125);
  assert.equal(snapCourseValue(1.25, 1.25), 1.25);
  assert.equal(snapCourseValue(0.29, 0.1), 0.3);
});
