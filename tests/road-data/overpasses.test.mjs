import assert from 'node:assert/strict';
import test from 'node:test';
import { crossings } from '../../tools/road-data/shared/overpasses.ts';

test('a plan crossing itself gives its two passages once, where its line meets', () => {
  // 400 m east, a left turn of 270° at 100 m radius, then south: it meets its first straight 300 m from its start.
  const arc = (3 * Math.PI) / 2;
  const pieces = [
    { length: 400, turn: 0 },
    { length: 100 * arc, turn: arc },
    { length: 300, turn: 0 },
  ];
  // A step of 0.7 m, so that the crossing lies within a stretch: two stretches meeting at their ends only touch.
  const found = crossings(pieces, 400 + 100 * arc + 300, 0.7);
  assert.equal(found.length, 1);
  assert.ok(Math.abs(found[0][0] - 300) < 1e-6);
  assert.ok(Math.abs(found[0][1] - (400 + 100 * arc + 100)) < 1e-6);
  // Short of the second passage there is none.
  assert.equal(crossings(pieces, 400 + 100 * arc + 50, 0.7).length, 0);
});

test("a crossing in a line's last cell, shorter than a step, lies within the line", () => {
  // 199.68 m east, a right turn of 270° at 50 m radius, then 50.05 m north: the line ends 485.35 m along, crossing its
  // first straight in its last cell, 0.35 m long at a step of 2 m.
  const arc = (3 * Math.PI) / 2;
  const pieces = [
    { length: 199.68055098076553, turn: 0 },
    { length: 50 * arc, turn: -arc },
    { length: 50.05, turn: 0 },
  ];
  const to = 199.68055098076553 + 50 * arc + 50.05;
  const found = crossings(pieces, to, 2);
  assert.equal(found.length, 1);
  assert.ok(found[0][1] <= to, `${found[0][1]} lies past the line's end ${to}`);
  // Where it ends exactly at the first straight, the crossing is its end.
  const exact = crossings(pieces.slice(0, 2).concat({ length: 50, turn: 0 }), 199.68055098076553 + 50 * arc + 50, 2);
  assert.ok(exact.every(([, b]) => b <= 199.68055098076553 + 50 * arc + 50 + 1e-9));
});
