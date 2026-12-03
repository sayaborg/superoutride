import assert from 'node:assert/strict';
import test from 'node:test';
import { arcRoad } from '../../tools/road-data/jaleco/road-heights.ts';

const near = (a, b) => Math.abs(a - b) < 1e-6;

/** A profile record as its table gives it, level and its camera tilting unless given. */
const record = (start, values) => ({
  start,
  radius: 0,
  rising: false,
  height: 0,
  run: 0,
  grade: 0,
  levelCamera: false,
  ...values,
});

test("a vertical arc's angle changes evenly along it, so a quarter circle rises its radius", () => {
  const R = 1000;
  const quarter = (Math.PI / 2) * R;
  const road = arcRoad(
    [
      record(0, { radius: R, rising: true }),
      // Straight up from the arc's end: 90° is 16,384 units of 65,536.
      record(quarter, { height: R, run: R, grade: 0x4000 }),
    ],
    quarter + 500,
  );
  assert.ok(near(road.height(quarter), R));
  assert.ok(near(road.angle(quarter / 2), Math.PI / 4));
  assert.ok(near(road.height(quarter + 500), R + 500));
  assert.ok(road.step < 1e-6);
  // It runs level its radius over the quarter circle, and none straight up from it.
  assert.ok(near(road.run(quarter), R));
  assert.ok(near(road.run(quarter / 2), R * Math.sin(Math.PI / 4)));
  assert.ok(near(road.run(quarter + 500), R));
});

test("a record starts at its table's height and angle: the road kinks and steps there; a falling arc bends down", () => {
  const road = arcRoad(
    [record(0), record(100, { grade: -0x1000 }), record(200, { radius: 400, height: -10, run: 190 })],
    300,
  );
  assert.ok(near(road.angle(150), -Math.PI / 8));
  assert.ok(near(road.height(199.999999), -100 * Math.sin(Math.PI / 8)));
  // The third record from its table's -10, a step from where the second's fall ends.
  assert.ok(near(road.height(200), -10));
  assert.ok(near(road.run(200), 190));
  assert.ok(near(road.step, 100 * Math.sin(Math.PI / 8) - 10));
  assert.ok(near(road.angle(300), -100 / 400));
});

test('its camera is level where its record is marked so', () => {
  const road = arcRoad([record(0), record(100, { grade: 0x800, levelCamera: true }), record(200)], 300);
  assert.deepEqual(
    [50, 100, 199, 200].map((s) => road.levelCamera(s)),
    [false, true, true, false],
  );
});
