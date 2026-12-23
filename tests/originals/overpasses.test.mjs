import assert from 'node:assert/strict';
import test from 'node:test';
import { crossings } from '../../tools/originals/shared/overpasses.ts';

// 400 m east, a left turn of 270° at 100 m radius, then 300 m south: it crosses its first straight 300 m from its start,
// within both straights, whatever its cells.
const arc = (3 * Math.PI) / 2;
const pieces = [
  { length: 400, turn: 0 },
  { length: 100 * arc, turn: arc },
  { length: 300, turn: 0 },
];
const length = 400 + 100 * arc + 300;
const second = 400 + 100 * arc + 100;

test('a plan crossing itself gives its two passages once, whichever cells hold the crossing', () => {
  // Steps that put the crossing within cells, and steps that put it at a cell's start or end on either passage.
  const steps = [0.7, 1, 2, 2.001, 3, 7, 10, 20, 25, 50, 60, ...[700, 701, 1000].map((k) => second / k)];
  for (const step of steps) {
    const found = crossings(pieces, length, step);
    assert.equal(found.length, 1, `a step of ${step} m finds ${found.length} crossings`);
    assert.ok(Math.abs(found[0][0] - 300) < 1e-6, `a step of ${step} m: ${found[0][0]}`);
    assert.ok(Math.abs(found[0][1] - second) < 1e-6, `a step of ${step} m: ${found[0][1]}`);
  }
  // Short of the second passage there is none.
  assert.equal(crossings(pieces, 400 + 100 * arc + 50, 0.7).length, 0);
});

test('a line holds its stations up to its end, not the end itself', () => {
  // Where it ends exactly at its first straight, its end only touches it: no crossing. A little further, one.
  for (const step of [1, 2, 3, 10]) {
    assert.equal(crossings(pieces, second, step).length, 0, `a step of ${step} m`);
    const found = crossings(pieces, second + 0.35, step);
    assert.equal(found.length, 1, `a step of ${step} m`);
    assert.ok(found[0][1] <= second + 0.35 && Math.abs(found[0][1] - second) < 1e-6);
  }
  // A lap's end is its start again: a circle of 1 km never crosses itself.
  const lap = [{ length: 1000, turn: 2 * Math.PI }];
  for (const step of [1, 2, 3, 10]) assert.equal(crossings(lap, 1000, step).length, 0, `a step of ${step} m`);
});
