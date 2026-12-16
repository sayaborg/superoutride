import assert from 'node:assert/strict';
import test from 'node:test';
import { lapRings, skyTurnPlan } from '../../tools/road-data/shared/curve-plan.ts';

const LENGTH = 24.576;

test("a road's plan turns as its farthest sky layer does: a turn's pixels a full turn", () => {
  // 128 intervals of 8 pixels on a 1,024-pixel turn: one full turn, left, its radius the arc's length over 2π.
  const [arc] = skyTurnPlan(new Array(128).fill(8), LENGTH, 1024, 1);
  assert.ok(Math.abs(arc.turn - 2 * Math.PI) < 1e-12);
  assert.ok(Math.abs(arc.length / arc.turn - (128 * LENGTH) / (2 * Math.PI)) < 1e-9);
  const [right] = skyTurnPlan([8], LENGTH, 1024, -1);
  assert.ok(Math.abs(right.turn + (2 * Math.PI) / 128) < 1e-12, 'a sign of −1 turns a positive value right');
});

test("a road's table is not read round: its end and its start stay apart", () => {
  const pieces = skyTurnPlan([5, 0, 0, 5], LENGTH, 768, 1);
  assert.deepEqual(
    pieces.map((p) => p.length),
    [LENGTH, 2 * LENGTH, LENGTH],
  );
});

/** The turn a lap's planned intervals make from `from` to before `to`, radians. */
const turned = (intervals, from, to) =>
  intervals.slice(from, to).reduce((sum, { value, length, scale }) => sum + value * scale * length, 0);

test("a circuit's lap of one ring turns once round, whichever way its values sum", () => {
  const values = [3, 0, 2, -1, 0, 4];
  for (const sign of [1, -1]) {
    const lap = lapRings(
      values.map((value, i) => ({ value: sign * value, length: 10 + i })),
      1,
    );
    assert.ok(Math.abs(turned(lap.intervals, 0, values.length) - sign * 2 * Math.PI) < 1e-12);
  }
});

test("a figure eight's left ring is the run read round whose values sum the most, each ring once round its way", () => {
  // Left from interval 4 round to interval 1, right from 2 to 3: the left ring crosses the table's start.
  const values = [2, 1, -3, -2, 0, 4];
  const lap = lapRings(
    values.map((value) => ({ value, length: 10 })),
    2,
  );
  const [left, right] = lap.rings;
  assert.deepEqual([left.from, left.to, right.from, right.to], [50, 20, 20, 50]);
  const all = [...lap.intervals, ...lap.intervals];
  assert.ok(Math.abs(turned(all, 5, 8) - 2 * Math.PI) < 1e-12, 'the left ring turns once round left');
  assert.ok(Math.abs(turned(all, 2, 4) + 2 * Math.PI) < 1e-12, 'the right ring turns once round right');
  assert.ok(Math.abs(turned(lap.intervals, 0, values.length)) < 1e-12, 'the lap closes in heading');
});
